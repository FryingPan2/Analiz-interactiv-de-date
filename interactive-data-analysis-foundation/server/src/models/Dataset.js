
import { DataTypes } from 'sequelize';
import { sequelize } from '../db.js';

const Dataset = sequelize.define(
  'Dataset',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    name: {
      type: DataTypes.STRING(120),
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [2, 120],
      },
    },

    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    source: {
      type: DataTypes.STRING(255),
      allowNull: false,
      defaultValue: 'generated',
    },

    recordCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        min: 0,
        isInt: true,
      },
    },

    status: {
      type: DataTypes.ENUM('pending', 'processing', 'ready', 'failed'),
      allowNull: false,
      defaultValue: 'pending',
    },

    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    },
  },
  {
    tableName: 'datasets',
    timestamps: true,
    indexes: [
      {
        fields: ['createdBy'],
      },
      {
        fields: ['status'],
      },
    ],
  }
);

export default Dataset;
